import { L } from './config.js'; import { PLACES as SPOTS } from '../map/places.js';
const wrap = (v) => v - L * Math.round(v / L), BIOMES = ['Willow Down', 'Linden Lawn', 'the Stone Stair', 'Cloudsea Ridge', 'the Amber Slopes', 'the Canola Sea', 'Hearth Hill', 'Birch Lake', 'Whalebone Flats', 'Lily Hollow', 'the Hollow of Light', 'the Grey Garden'], W = new Float32Array(12);
/** a name for where one is: a place close by, else the land */
export function whereIs(field, x, z) { let best = null, bd = 1; for (const p of SPOTS) { const d = Math.hypot(wrap(p.x - x), wrap(p.z - z)) / Math.max(70, p.r * 1.6); if (d < bd) { bd = d; best = p.name; } } if (best) return best; try { field.biomes(x, z, W); let m = 0; for (let i = 1; i < 12; i++) if (W[i] > W[m]) m = i; return BIOMES[m][0].toUpperCase() + BIOMES[m].slice(1); } catch { return ''; } }
// writes the walk under way: every few seconds, when the window is hidden, when the page closes. `on` is false on the title page
export function autosave(ctx, everySeconds = 5) {
  let t = 0, deep = 0, secs = 0; const p = ctx.player, walks = ctx.walks, chart = () => ctx.map?.chart;
  const now = () => ({ x: +wrap(p.pos.x).toFixed(2), z: +wrap(p.pos.z).toFixed(2), y: +p.pos.y.toFixed(2), yaw: +p.rig.yawT.toFixed(3), pitch: +p.rig.pitchT.toFixed(3), place: whereIs(ctx.field, p.pos.x, p.pos.z) });
  const api = { on: false, now, save(all = false) { const r = walks?.now; if (!r || !api.on) return; chart()?.save(); r.secs += secs; secs = 0; walks.patch({ ...now(), at: Date.now() }); const c = chart(); if (c) { r.found = c.found; r.rests = c.rests.size; if (all) r.share = c.known; } walks.flush(); if (all) walks.put(); },
    update(dt, counts) { if (!api.on) return; if (counts) secs += dt; if ((t += dt) > everySeconds) { t = 0; deep += everySeconds; api.save(deep >= 60); if (deep >= 60) deep = 0; } } };
  addEventListener('visibilitychange', () => { if (document.hidden) api.save(true); }); addEventListener('pagehide', () => api.save(true)); return api;
}
