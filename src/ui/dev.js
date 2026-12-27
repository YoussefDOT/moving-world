// dev.js - a small door for unfinished things. At the moment behind it: the camera hands ( src/track ).
// This keeps them out of the way, it does not guard a secret: everybody can read the code of a web page.
import { settings, set } from '../core/settings.js';
const WORD = '1445';
export function createDev({ el, go, syncs }) {
  const field = el('input', { type: 'password', autocomplete: 'off', inputMode: 'numeric', maxLength: 12 }), note = el('p', { className: 'note' }), form = el('form', { className: 'line2' }, field, el('button', { type: 'submit', textContent: 'Unlock' })), off = go('Switch the camera hands off', () => { set({ dev: false, camera: false }); location.reload(); });
  field.setAttribute('aria-label', 'Dev password'); field.placeholder = 'Dev password';
  form.addEventListener('submit', (e) => { e.preventDefault(); if (field.value === WORD) { set({ dev: true }); note.textContent = 'Unlocked. Loading again.'; setTimeout(() => location.reload(), 500); } else { field.value = ''; note.textContent = 'That is not it.'; } });   // the camera part loads with the world, so the world loads again; your place is kept
  const box = el('details', { className: 'dev' }, el('summary', { textContent: 'Unfinished things' }), form, off, note); syncs.push(() => { form.hidden = settings.dev; off.hidden = !settings.dev; note.textContent = settings.dev ? 'Camera hands are unlocked: see "Use your camera" above.' : ''; });
  return box;
}
