import { boot, onView, setWarm } from './pwa/gate.js'; import { mountGate } from './pwa/ui.js'; import { registerWorker } from './pwa/register.js'; import { readWorldManifest } from './pwa/worldCache.js'; import { setManifest } from './core/paths.js'; import { flags } from './core/config.js'; import { loadSave, keepBack } from './core/save.js'; import { settings, set } from './core/settings.js'; import { codeOf, cleanName } from './net/words.js';
const canvas = document.querySelector('#view'), gate = document.querySelector('#gate'), fromSpawn = new URLSearchParams(location.search).has('spawn');
const SPAWN = { x: -12, z: 236, yaw: -20 * Math.PI / 180, pitch: 0.06 };   // the hero bench on the skyline, the willow beside it
let game, invite = codeOf(location.hash);
// a link brings you to a friend; after a reload you go back to the walk you were on
const meet = () => { const net = game.ctx.net; game.ctx.entered = true; if (!net) return; let was = null; try { was = sessionStorage.getItem('mw.room'); } catch {} if (invite && invite !== was) net.join(invite); else if (was) net.join(was, false); };
const saved = flags.dev || fromSpawn ? null : loadSave(); if (fromSpawn) keepBack(loadSave());
async function make(onProgress) { const { create } = await import('./game.js'); game = await create({ canvas, spawn: saved ?? SPAWN, firstBench: SPAWN, onProgress }); globalThis.__mw = game; return game; }
if (flags.dev) { gate.remove(); make().then((g) => { g.start(); meet(); globalThis.__ready = true; }, (e) => { console.error(e); globalThis.__failed = String(e.stack ?? e); }); }
else {
  mountGate(gate, { saved, onBeginAgain: () => { keepBack(saved); game.ctx.player.place(SPAWN.x, SPAWN.z, SPAWN.yaw, SPAWN.pitch); }, askCamera: settings.dev && !settings.camera, invited: invite && { name: settings.name, setName: (n) => set({ name: cleanName(n) }), decline: () => { invite = null; history.replaceState(null, '', location.pathname); try { sessionStorage.removeItem('mw.room'); } catch {} } }, onEnter: (e, how) => { game.ctx.audio?.resume?.(); meet(); if (how === 'camera') { game.ctx.modules.ui.camera.open(); return; } game.ctx.player.input.lock?.(); document.body.classList.add('walking'); } });
  onView(async (v) => { if (v !== 'WARMING' || game) return; try { if (import.meta.env.PROD) setManifest(await readWorldManifest()); await make((k, name, hint) => gate.built?.(k, hint)); game.start(); setWarm(); } catch (e) { console.error(e); gate.querySelector('[data-line]').textContent = e.message; } });
  boot(); registerWorker({ onUpdateReady() {} });
}
