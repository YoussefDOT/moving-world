// Many pictures and true costs from one load of the real game, so a turn at the shared GPU is short.
// /dev/grass-tour.html?dev&v=name;x,z,heading,pitch[,eye];KeyW,18;seconds;flags;js|name;...     flags: b = measure this view with and without grass and plants, n = no picture, s = stay where the last view ended and only turn by heading, pitch
// &tag=a names the files, &seq=3 takes that many frames in a row. Pictures are posted to the dev server ( its config has a /__save handler ), numbers wait in globalThis.__info for tools/shot.mjs --eval.
import { create } from '../src/game.js'; import { BIOMES } from '../src/flora/tint.js';
const q = new URLSearchParams(location.search), views = (q.get('v') ?? 's;-10,296,8,-4').split('|').map((s) => { const [name, at, move = '', wait = '1.2', fl = '', ...js] = s.split(';'); return { name, at: at.split(',').map(Number), move, wait: +wait, fl, js: js.join(';') }; }), info = globalThis.__info = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), canvas = document.querySelector('#view'), D = Math.PI / 180, raf = () => new Promise((r) => requestAnimationFrame(r));
const snap = () => new Promise((r) => requestAnimationFrame(() => { const c = new OffscreenCanvas(canvas.width, canvas.height); c.getContext('2d').drawImage(canvas, 0, 0); r(c); }));
const send = async (name, c) => { const b = await c.convertToBlob({ type: 'image/png' }); await fetch('/__save?n=' + (q.get('tag') ?? 't') + '_' + name + '.png', { method: 'POST', body: b }); };
// __plan('moss:5,fern:1:0:shade') : only these species everywhere, plants per m2, colony size, place
globalThis.__plan = (spec) => { const f = __mw.ctx.modules.plants.field, l = spec.split(',').map((s) => { const [n, d = 5, c = 0, w = ''] = s.split(':'); return [n, +d, +c, w]; }); f.setPlan(Object.fromEntries(BIOMES.map((b) => [b, l]))); const N = f.species.map((e) => e.name); f.only = new Set(l.map((e) => N.indexOf(e[0]))); };
(async () => {
  const f = views[0].at, game = await create({ canvas, spawn: { x: f[0], z: f[1], yaw: -(f[2] ?? 0) * D, pitch: (f[3] ?? 0) * D } }), { ctx } = game, p = ctx.player; globalThis.__mw = game; game.start();
  // frames back to back with two or three in flight, so the GPU stays at its full clock: ms per frame
  let ts = performance.now(); const cost = async (n = 21) => { const qu = ctx.renderer.backend.device.queue, run = async (k) => { const t = performance.now(); for (let i = 0; i < k; i++) { game.frame(ts += 16.7); if (i % 3 === 2) await qu.onSubmittedWorkDone(); } await qu.onSubmittedWorkDone(); return (performance.now() - t) / k; }; await run(6); return run(n); };
  for (const v of views) {
    const [x, z, h = 0, pi = 0, eye = 0] = v.at; p.input.keys.clear(); if (v.fl.includes('s')) p.rig.addLook(-h * D, pi * D); else p.place(x, z, -h * D, pi * D); p.eyeOffset = eye; for (let i = 0; i < 3; i++) await raf(); if (!v.fl.includes('s')) ctx.modules.sky?.snap?.(x, z); await sleep(v === views[0] ? 900 : 300);
    let run = !!v.move, t = performance.now(); if (run) { const [key, yaw = 0] = v.move.split(','); if (key !== '-') p.input.keys.add(key); const step = () => { if (!run) return; const n = performance.now(); p.rig.addLook(+yaw * D * (n - t) / 1000, 0); t = n; requestAnimationFrame(step); }; step(); }
    if (v.js) try { info[v.name + '.js'] = await (0, eval)(v.js); } catch (e) { info[v.name + '.js'] = e.message; } await sleep(v.wait * 1000);
    const pics = []; if (!v.fl.includes('n')) for (let i = 0; i < +(q.get('seq') ?? 1); i++) pics.push(await snap()); run = false; p.input.keys.clear(); for (const [i, c] of pics.entries()) await send(v.name + (i ? '_' + i : ''), c);
    const m = ctx.modules, I = info[v.name] = { pos: [+p.pos.x.toFixed(1), +p.pos.z.toFixed(1)], grass: await m.grass?.debug.counts(), plants: m.plants ? await m.plants.debug.counts() : 0 };
    I.draws = [ctx.renderer.info.render.drawCalls, m.plants ? m.plants.field.groups.filter((g) => g.o.visible).length + ' objects, ' + m.plants.field.groups.reduce((a, g) => a + g.offs.length, 0) + ' calls' : 0];
    if (v.fl.includes('b')) { // what is hidden, and whether its compute pass still runs
      game.stop(); await raf(); const sets = [['all', []]]; for (const k of ['grass', 'plants']) if (m[k]) { sets.push(['no ' + k, [m[k].object], m[k]]); if (q.has('deep')) sets.push([k + ' compute only', [m[k].object]], [k + ' no shade', m[k].field.casters]); }
      const L = sets.map(() => []); for (let r = 0; r < 3; r++) for (const [i, [, objs, mod]] of sets.entries()) { const vis = objs.map((o) => o.visible), up = mod?.update; for (const o of objs) o.visible = false; if (mod) mod.update = () => {}; L[i].push(await cost()); objs.forEach((o, j) => { o.visible = vis[j]; }); if (mod) mod.update = up; }
      I.ms = Object.fromEntries(sets.map(([n], i) => [n, +Math.min(...L[i]).toFixed(2)])); game.start(); await raf();
    }
  }
  globalThis.__ready = true;
})().catch((e) => { console.error(e); globalThis.__failed = String(e.stack ?? e); });
