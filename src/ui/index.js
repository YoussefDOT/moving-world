import './ui.css';
import { settings, set, applySettings, PRESETS } from '../core/settings.js'; import { autosave, keepBack, loadBack } from '../core/save.js'; import { flags } from '../core/config.js'; import { createCamera } from './camera.js';
const NOTES = { natural: 'A calm head, a real walk.', footage: 'Steadier and slower, for talking over.', gopro: 'Worn camera: wider, looser, more step.', still: 'No walking motion at all.' };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export async function create(ctx) {
  const { player, events, canvas } = ctx, hud = document.querySelector('#hud') ?? document.body.appendChild(el('div', { id: 'hud' })), hint = el('div', { id: 'hint', role: 'status' }); hud.append(hint);
  const saver = autosave(ctx); applySettings(ctx); let open = false, clean = false;
  // ---- pause: the world stays alive and visible on the right, so every change is seen at once
  const slider = (label, key, min, max, step, fmt) => { const out = el('output'), i = el('input', { type: 'range', min, max, step }); i.setAttribute('aria-label', label); const show = () => { i.value = settings[key]; out.textContent = fmt(settings[key]); }; i.addEventListener('input', () => { set({ [key]: +i.value }); out.textContent = fmt(+i.value); }); syncs.push(show); return el('div', { className: 'row' }, el('span', { textContent: label }), i, out); };
  const check = (label, key) => { const i = el('input', { type: 'checkbox' }); syncs.push(() => { i.checked = settings[key]; }); i.addEventListener('change', () => set({ [key]: i.checked })); return el('label', { className: 'check' }, i, label); };
  const syncs = [], pct = (v) => Math.round(v * 100) + '%';
  const seg = el('div', { className: 'seg', role: 'group' }), note = el('p', { className: 'note' }); seg.setAttribute('aria-label', 'View');
  for (const [k, p] of Object.entries(PRESETS)) { const b = el('button', { type: 'button', textContent: p.label }); b.addEventListener('click', () => { set({ preset: k }); sync(); }); syncs.push(() => { const on = settings.preset === k; b.setAttribute('aria-pressed', on); if (on) note.textContent = NOTES[k]; }); seg.append(b); }
  const go = (text, fn) => { const b = el('button', { type: 'button', textContent: text }); b.addEventListener('click', fn); return b; };
  const cam = createCamera(ctx, { el, go, slider, check, syncs, pct, enter: () => { open = false; pause.classList.remove('on'); document.body.classList.remove('walking'); }, leave: () => resume(), isOpen: () => open });
  const back = go('Go back to where I was', () => { const s = loadBack(); if (s) { player.place(s.x, s.z, s.yaw, s.pitch, s.y); events.emit('teleport'); resume(); } });
  const pause = el('section', { id: 'pause' }, el('div', { className: 'panel' }, el('h2', { textContent: 'Resting' }),
    el('div', { className: 'go' }, go('Keep walking', () => resume()), cam.start, go('Start again from the first bench', () => { keepBack(saver.now()); const s = ctx.firstBench; player.place(s.x, s.z, s.yaw, s.pitch, s.y); events.emit('teleport'); resume(); }), back,
      go('Full screen', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})))),
    cam.panel,
    el('fieldset', {}, el('legend', { textContent: 'View' }), seg, note, slider('Walking motion', 'bob', 0, 1.2, .05, pct), slider('View width', 'fov', 45, 75, 1, (v) => v + '°'), slider('Mouse speed', 'sens', .2, 5, .05, (v) => v.toFixed(2)), slider('Walking pace', 'pace', 1.2, 4.5, .1, (v) => v.toFixed(1)), slider('Motion blur', 'blur', 0, 1, .05, pct), check('Invert up and down', 'invertY'), check('Film grain', 'grain')),
    el('fieldset', {}, el('legend', { textContent: 'Sound' }), slider('Volume', 'volume', 0, 1, .02, pct), check('Leave room for a voice', 'narration')),
    el('fieldset', {}, el('legend', { textContent: 'Words' }), check('Show what the stones say', 'captions'), check('Show small hints', 'hints')),
    el('dl', { className: 'keys' }, ...[['W A S D', 'walk'], ['Shift, Ctrl', 'jog, stroll'], ['Space', 'jump, rise in water'], ['Ctrl in water', 'dive'], ['E', 'sit, stand, open'], ['F', 'walk by itself'], ['C', 'words on or off'], ['H', 'hide everything'], ['M', 'mute']].flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])), cam.album));
  pause.setAttribute('aria-label', 'Resting'); document.body.append(pause);
  const sync = () => { for (const f of syncs) f(); back.hidden = !loadBack(); };
  const show = () => { if (open) return; open = true; sync(); pause.classList.add('on'); document.body.classList.remove('walking'); player.input.keys.clear(); saver.save(); pause.querySelector('button').focus({ preventScroll: true }); };
  const resume = () => { cam.hide(); ctx.track?.center(); open = false; pause.classList.remove('on'); document.body.classList.add('walking'); canvas.focus(); player.input.lock(); };
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === canvas) { cam.hide(); open = false; pause.classList.remove('on'); document.body.classList.add('walking'); } else if (document.body.classList.contains('walking')) show(); });
  canvas.addEventListener('click', () => { if (document.pointerLockElement !== canvas && !document.querySelector('#gate')?.isConnected || flags.dev) player.input.lock(); });
  addEventListener('keydown', (e) => { if (e.repeat || e.metaKey || cam.busy) return;
    if (e.code === 'Escape' && open) resume(); else if (open) return;
    else if (e.code === 'Escape') { if (document.pointerLockElement !== canvas) show(); }
    else if (e.code === 'KeyH') { clean = !clean; hud.style.visibility = clean ? 'hidden' : ''; } else if (e.code === 'KeyC') set({ captions: !settings.captions });
    else if (e.code === 'KeyF') { player.drift.on = !player.drift.on; if (player.drift.on) navigator.wakeLock?.request('screen').catch(() => {}); } else if (e.code === 'KeyM') { ctx.audio?.setVolume?.(ctx.muted ? settings.volume : 0); ctx.muted = !ctx.muted; } });
  // ---- hints: only after you have stopped beside something usable, at most three times, never again once used
  const learned = (() => { try { return JSON.parse(localStorage.getItem('mw.learned')) ?? {}; } catch { return {}; } })(), keep = () => { try { localStorage.setItem('mw.learned', JSON.stringify(learned)); } catch {} };
  let still = 0, shown = '', count = 0; const say = (id, key, text) => { if (id === shown) return; shown = id; if (!id) { hint.classList.remove('on'); return; } hint.replaceChildren(el('kbd', { textContent: key }), text); hint.classList.add('on'); learned[id] = (learned[id] ?? 0) + 1; keep(); };
  events.on('sit', () => { learned.sit = 9; keep(); say(''); }); events.on('use', (d) => { learned[d?.id ?? 'use'] = 9; keep(); say(''); });
  return { name: 'ui', saver, resume, show, camera: cam, update(dt) {
    saver.update(dt); cam.update(dt); still = player.speed < .1 && !player.seated ? still + dt : 0; if (!settings.hints || clean || open || cam.busy) { if (shown) say(''); return; }
    const near = still > 1.2 ? ctx.usable?.() : null;                       // set by the player: { id, text } of what E would do here
    if (near && near.id !== 'ground' && (learned[near.id] ?? 0) < (shown === near.id ? 99 : 3)) say(near.id, 'E', near.text); else if (shown) say('');
  } };
}
