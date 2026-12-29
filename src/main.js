import { boot, onView, setWarm } from './pwa/gate.js'; import { mountGate } from './pwa/ui.js'; import { registerWorker } from './pwa/register.js'; import { readWorldManifest } from './pwa/worldCache.js'; import { setManifest } from './core/paths.js'; import { flags } from './core/config.js'; import { Walks } from './core/walks.js'; import { settings } from './core/settings.js'; import { codeOf } from './net/words.js';
const canvas = document.querySelector('#view'), gate = document.querySelector('#gate'), fromSpawn = new URLSearchParams(location.search).has('spawn');
const SPAWN = { x: -12, z: 236, yaw: -20 * Math.PI / 180, pitch: 0.06 };   // the hero bench on the skyline, the willow beside it
let game; const invite = codeOf(location.hash), kept = Walks.open();       // the save states of this device ( src/core/walks.js )
// after a reload in company: { room, own }. own = it was my walk they were on
const before = () => { try { const s = JSON.parse(sessionStorage.getItem('mw.room')); return s?.room ? s : null; } catch { return null; } };
async function make(onProgress) { const [{ create }, walks] = await Promise.all([import('./game.js'), kept]); game = await create({ canvas, walks, spawn: flags.dev || fromSpawn ? SPAWN : walks.mine ?? SPAWN, firstBench: SPAWN, onProgress }); globalThis.__mw = game; return game; }
if (flags.dev) {
  // straight in, without a title page. ?dev&title shows it
  gate.remove(); make().then((g) => { g.start(); const { ctx } = g, ui = ctx.modules.ui, was = before(); if (new URLSearchParams(location.search).has('title')) ui?.title.show(); else { ctx.entered = true; if (ui) { if (!ctx.walks.mine) { const r = ctx.walks.add({ ...ctx.spawn }); ctx.walks.id = r.id; ctx.journey.fresh = false; ctx.map?.chart?.swap({ get: () => null, set: (v) => { r.chart = v; } }); } ui.saver.on = true; } if (ctx.net) { if (invite && invite !== was?.room) ctx.net.join(invite); else if (was) ctx.net.join(was.room, !was.own); } } globalThis.__ready = true; }, (e) => { console.error(e); globalThis.__failed = String(e.stack ?? e); });
} else {
  mountGate(gate, { invited: !!invite, onTitle: () => { const was = before(); game.ctx.modules.ui.title.show(invite && invite !== was?.room ? { room: invite } : was ? { ...was, back: true } : null, settings.name); } });
  onView(async (v) => { if (v !== 'WARMING' || game) return; try { if (import.meta.env.PROD) setManifest(await readWorldManifest()); await make((k, name, hint) => gate.built?.(k, hint)); game.start(); setWarm(); } catch (e) { console.error(e); gate.querySelector('[data-line]').textContent = e.message; } });
  boot(); registerWorker({
    // before the walk, or on the title page with nothing open. Never in company, never while somebody types
    free: () => !game?.ctx.net?.on && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '') && !document.querySelector('#pause.on, #photo.on, #veil.on') && (gate.isConnected || !!document.querySelector('#title.on')),
    onUpdateReady: () => game?.ctx.modules.ui?.friends.tell?.('A new version is ready. It loads when you are back on the title page'),
  });
}
