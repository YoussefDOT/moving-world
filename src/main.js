import { boot, onView, setWarm } from './pwa/gate.js'; import { mountGate } from './pwa/ui.js'; import { registerWorker } from './pwa/register.js'; import { readWorldManifest } from './pwa/worldCache.js'; import { setManifest } from './core/paths.js'; import { flags } from './core/config.js'; import { loadSave, keepBack } from './core/save.js'; import { settings } from './core/settings.js';
const canvas = document.querySelector('#view'), gate = document.querySelector('#gate'), fromSpawn = new URLSearchParams(location.search).has('spawn');
const SPAWN = { x: -12, z: 236, yaw: -20 * Math.PI / 180, pitch: 0.06 };   // the hero bench on the skyline, the willow beside it
let game;
const saved = flags.dev || fromSpawn ? null : loadSave(); if (fromSpawn) keepBack(loadSave());
async function make(onProgress) { const { create } = await import('./game.js'); game = await create({ canvas, spawn: saved ?? SPAWN, firstBench: SPAWN, onProgress }); globalThis.__mw = game; return game; }
if (flags.dev) { gate.remove(); make().then((g) => { g.start(); globalThis.__ready = true; }, (e) => { console.error(e); globalThis.__failed = String(e.stack ?? e); }); }
else {
  mountGate(gate, { saved, onBeginAgain: () => { keepBack(saved); game.ctx.player.place(SPAWN.x, SPAWN.z, SPAWN.yaw, SPAWN.pitch); }, askCamera: !settings.camera, onEnter: (e, how) => { game.ctx.audio?.resume?.(); if (how === 'camera') { game.ctx.modules.ui.camera.open(); return; } game.ctx.player.input.lock?.(); document.body.classList.add('walking'); } });
  onView(async (v) => { if (v !== 'WARMING' || game) return; try { if (import.meta.env.PROD) setManifest(await readWorldManifest()); await make(); game.start(); setWarm(); } catch (e) { console.error(e); gate.querySelector('[data-line]').textContent = e.message; } });
  boot(); registerWorker({ onUpdateReady() {} });
}
