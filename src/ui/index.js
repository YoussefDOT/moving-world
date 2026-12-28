import './ui.css';
import { settings, set, applySettings, PRESETS } from '../core/settings.js'; import { autosave, keepBack, loadBack } from '../core/save.js'; import { flags } from '../core/config.js'; import { createDev } from './dev.js'; import { createTogether } from './together.js'; import { createMic } from './mic.js'; import { createFound } from './found.js';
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
  const pace = slider('Walking pace', 'pace', 1.2, 4.5, .1, (v) => v.toFixed(1)); syncs.push(() => { const theirs = ctx.net?.on && !ctx.net.host; pace.classList.toggle('theirs', !!theirs); pace.querySelector('input').disabled = !!theirs; pace.title = theirs ? `${ctx.net.nameOf(ctx.net.hostId)} sets the pace for everybody` : ''; });
  const go = (text, fn) => { const b = el('button', { type: 'button', textContent: text }); b.addEventListener('click', fn); return b; };
  // the camera hands are switched off for now: without the dev password there is no trace of them, and nothing of them is loaded
  const none = () => el('div', { hidden: true }), cam = !ctx.track ? { start: none(), panel: none(), album: none(), busy: false, hide() {}, update() {}, open() {} } : (await import('./camera.js')).createCamera(ctx, { el, go, slider, check, syncs, pct, enter: () => { open = false; pause.classList.remove('on'); document.body.classList.remove('walking'); }, leave: () => resume(), isOpen: () => open });
  const withYou = createTogether(ctx, { el, go, slider, syncs, pct, resume: () => resume(), isOpen: () => open }), mic = createMic(ctx, { el, go, slider, syncs, pct, isOpen: () => open, stand: () => withYou.stand() }), dev = createDev({ el, go, syncs }); hud.append(withYou.words, ...mic.words); const found = createFound(ctx, { el, hud, isOpen: () => open });
  const back = go('Go back to where I was', () => { const s = loadBack(); if (s) { player.place(s.x, s.z, s.yaw, s.pitch, s.y); events.emit('teleport'); resume(); } });
  const pause = el('section', { id: 'pause' }, el('div', { className: 'panel' }, el('h2', { textContent: 'Resting' }),
    el('div', { className: 'go' }, go('Keep walking', () => resume()), cam.start, go('Start again from the first bench', () => { keepBack(saver.now()); const s = ctx.firstBench; player.place(s.x, s.z, s.yaw, s.pitch, s.y); events.emit('teleport'); resume(); }), back,
      go('Full screen', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})))),
    cam.panel, withYou.box, mic.box, withYou.dress,
    el('fieldset', {}, el('legend', { textContent: 'View' }), seg, note, slider('Walking motion', 'bob', 0, 1.2, .05, pct), slider('View width', 'fov', 45, 75, 1, (v) => v + '°'), slider('Mouse speed', 'sens', .2, 5, .05, (v) => v.toFixed(2)), pace, slider('Motion blur', 'blur', 0, 1, .05, pct), check('Invert up and down', 'invertY'), check('Film grain', 'grain')),
    el('fieldset', {}, el('legend', { textContent: 'Sound' }), slider('Volume', 'volume', 0, 1, .02, pct), check('Leave room for a voice', 'narration'), check('I use loudspeakers, not headphones', 'loudspeakers')),
    el('fieldset', {}, el('legend', { textContent: 'Words' }), check('Show what the stones say', 'captions'), check('Show small hints', 'hints')),
    el('dl', { className: 'keys' }, ...[['W A S D', 'walk'], ['Shift, Ctrl', 'jog, stroll'], ['Space', 'jump, rise in water'], ['Ctrl in water', 'dive'], ['E', 'sit, stand, open'], ['Q', 'sit down quickly'], ['Q, held', 'slide down a slope'], ['F', 'walk by itself'], ['C', 'words on or off'], ['H', 'hide everything'], ['M or Tab, held', 'open your map'], ['Wheel, map open', 'bring it closer'], ['N', 'sound on or off'], ...(ctx.net?.server ? [['G', 'things to do together'], ['T', 'mute, unmute'], ['V, held', 'call out']] : [])].flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])), cam.album, dev));
  pause.setAttribute('aria-label', 'Resting'); document.body.append(pause);
  const sync = () => { for (const f of syncs) f(); back.hidden = !loadBack(); };
  const show = () => { if (open) return; open = true; sync(); pause.classList.add('on'); document.body.classList.remove('walking'); player.input.keys.clear(); saver.save(); pause.querySelector('button').focus({ preventScroll: true }); };
  // without a captured mouse there may be no Esc key either ( tablets ): a small button to rest
  const rest = el('button', { id: 'rest', type: 'button', textContent: 'II' }); rest.setAttribute('aria-label', 'Rest'); rest.addEventListener('click', () => show()); document.body.append(rest);
  const resume = () => { cam.hide(); withYou.close(); mic.close(); ctx.track?.center(); open = false; pause.classList.remove('on'); document.body.classList.add('walking'); canvas.focus(); player.input.lock(); };
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === canvas) { cam.hide(); withYou.close(); mic.close(); open = false; pause.classList.remove('on'); document.body.classList.add('walking'); } else if (document.body.classList.contains('walking')) show(); });
  canvas.addEventListener('click', () => { if (document.pointerLockElement !== canvas && !document.querySelector('#gate')?.isConnected || flags.dev) player.input.lock(); });
  addEventListener('keydown', (e) => { if (e.repeat || e.metaKey || cam.busy || e.code !== 'Escape' && /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) return;
    if (e.code === 'Escape' && open) resume(); else if (open) { if (e.code === 'KeyT') mic.toggle(); return; }
    else if (e.code === 'Escape') { if (document.pointerLockElement !== canvas) show(); }
    else if (e.code === 'KeyH') { clean = !clean; hud.style.visibility = clean ? 'hidden' : ''; } else if (e.code === 'KeyC') set({ captions: !settings.captions });
    else if (e.code === 'KeyT') { if (ctx.net?.on) mic.toggle(); } else if (e.code === 'KeyF') { player.drift.on = !player.drift.on; if (player.drift.on) navigator.wakeLock?.request('screen').catch(() => {}); } else if (e.code === 'KeyN') { ctx.audio?.setVolume?.(ctx.muted ? settings.volume : 0); ctx.muted = !ctx.muted; } });
  // ---- hints: only after you have stopped beside something usable, at most three times, never again once used
  const learned = (() => { try { return JSON.parse(localStorage.getItem('mw.learned')) ?? {}; } catch { return {}; } })(), keep = () => { try { localStorage.setItem('mw.learned', JSON.stringify(learned)); } catch {} };
  let still = 0, down = 0, shown = '', count = 0; const say = (id, key, text) => { if (id === shown) return; shown = id; if (!id) { hint.classList.remove('on'); return; } hint.replaceChildren(el('kbd', { textContent: key }), text); hint.classList.add('on'); learned[id] = (learned[id] ?? 0) + 1; keep(); };
  events.on('sit', () => { learned.sit = 9; keep(); say(''); }); events.on('slide', () => { if (player.sliding && player.slide.far > 6 && learned.slide !== 9) { learned.slide = 9; keep(); say(''); } }); events.on('map-open', () => { learned.map = 9; keep(); say(''); }); events.on('use', (d) => { learned[d?.id ?? 'use'] = 9; keep(); say(''); });
  return { name: 'ui', mic, saver, resume, show, camera: cam, update(dt) {
    saver.update(dt); cam.update(dt); withYou.update(dt); mic.update(dt); rest.classList.toggle('on', player.input.free && !open && !clean); found.update(dt, player.input.free && !open && !clean); still = player.speed < .1 && (!player.seated || ctx.net?.moments?.table?.on) ? still + dt : 0; if (!settings.hints || clean || open || cam.busy || ctx.map?.open > .1) { if (shown) say(''); return; }
    const near = still > (ctx.net?.on ? .5 : 1.2) ? ctx.usable?.() : null;                       // set by the player: { id, text } of what E would do here
    // walking down a real slope for a while: say once or twice that there is a quicker way
    const b = player.body; down = b.grounded && b.wantMove && b.along < -13 && !player.sliding ? down + dt : Math.max(0, down - 2 * dt); if (!near && down > (shown === 'slide' ? 0 : 1.2) && (learned.slide ?? 0) < (shown === 'slide' ? 9 : 3)) { down = Math.min(down, 2.5); say('slide', 'Q', 'hold to slide down'); return; }
    if (!near && found.hint(dt, (learned.map ?? 0) < (shown === 'map' ? 99 : 4))) { say('map', 'M', 'hold to open your map'); return; }
    if (near && near.id !== 'ground' && (near.id === 'greet' || near.id === 'tea' || (learned[near.id] ?? 0) < (shown === near.id ? 99 : 3))) say(near.id, 'E', near.text); else if (shown) say('');
  } };
}
