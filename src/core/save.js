import { L } from './config.js';
const KEY = 'mw.save', BACK = 'mw.back', wrap = (v) => v - L * Math.round(v / L);
const read = (k) => { try { const s = JSON.parse(localStorage.getItem(k)); return s && Number.isFinite(s.x) && Number.isFinite(s.z) ? s : null; } catch { return null; } };
const write = (k, s) => { try { localStorage.setItem(k, JSON.stringify(s)); } catch {} };
export const loadSave = () => read(KEY), loadBack = () => read(BACK);
export const keepBack = (s) => { if (s) write(BACK, s); };             // where you were before starting over: nothing is ever lost
export function autosave(ctx, everySeconds = 5) {
  let t = 0; const p = ctx.player, w = new Float32Array(12);
  const now = () => { let place = ''; try { ctx.field.biomes(p.pos.x, p.pos.z, w); let m = 0; for (let i = 1; i < 12; i++) if (w[i] > w[m]) m = i; place = PLACES[m]; } catch {}
    return { x: +wrap(p.pos.x).toFixed(2), z: +wrap(p.pos.z).toFixed(2), y: +p.pos.y.toFixed(2), yaw: +p.rig.yawT.toFixed(3), pitch: +p.rig.pitchT.toFixed(3), place, at: Date.now() }; };
  const save = () => write(KEY, now()); addEventListener('visibilitychange', () => { if (document.hidden) save(); }); addEventListener('pagehide', save);
  return { now, save, update(dt) { if ((t += dt) > everySeconds) { t = 0; save(); } } };
}
export const PLACES = ['Willow Down', 'Linden Lawn', 'the Stone Stair', 'Cloudsea Ridge', 'the Amber Slopes', 'the Canola Sea', 'Hearth Hill', 'Birch Lake', 'Whalebone Flats', 'Lily Hollow', 'the Hollow of Light', 'the Grey Garden'];
