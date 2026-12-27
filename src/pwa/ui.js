import { BASE } from '../core/paths.js';
import { Waiting } from './waiting.js';
import { onView, progress, pressDownload, pressOpen, pressOpenViaChrome, continueInWebsite, retry, enter } from './gate.js';

//            line under the title                                                       main button          link  bar  quiet button
const COPY = {
  BLANK:         ['', null, false, false, null],
  INSTALL:       ['A quiet world to walk through. Only wind, water and footsteps.', 'Download', false, false, 'continue in website'],
  NO_INSTALL:    ['A quiet world to walk through. Only wind, water and footsteps.', 'Step inside', false, false, null],
  INSTALLING:    ['Chrome will ask twice: Next, then Install.', null, false, true, null],
  LOADING:       ['The world is loading.', null, false, true, null],
  WARMING:       ['Almost there.', null, false, true, null],
  OPEN_IN_APP:   ['Moving World is installed. Open in app?', null, true, false, 'continue in website'],
  OPEN_FALLBACK: ['Chrome opened a tab instead of the app. Press the button, then choose Open.', 'Open in app', false, false, 'continue in website'],
  ALREADY_OPEN:  ['Moving World is already open in its own window.', 'Bring it to the front', false, false, 'continue in website'],
  HANDED_OFF:    ['Moving World is open in its own window. You can close this tab.', null, false, false, 'continue in website'],
  RETRY:         ['The download stopped. What you already have is kept.', 'Try again', false, false, null],
  TITLE:         ['Click to walk. Press Esc to let go of the mouse.', 'Step inside', false, false, null],
  GAME:          ['', null, false, false, null],
};
const MAIN = { INSTALL: pressDownload, NO_INSTALL: continueInWebsite, OPEN_FALLBACK: pressOpenViaChrome, ALREADY_OPEN: pressOpenViaChrome, RETRY: retry };

export function mountGate(root, { onEnter, saved = null, onBeginAgain = () => {}, askCamera = true, invited = null }) {
  if (saved) COPY.TITLE = [saved.place ? `You stopped near ${saved.place}.` : 'Your place is kept.', 'Keep walking', false, false, 'start from the first bench'];
  // somebody sent a link: say so on every page before the walk, keep the link when the app window takes over, and ask what they are called
  if (invited) { for (const k of ['INSTALL', 'NO_INSTALL']) COPY[k][0] = 'A friend is waiting for you on a walk.'; COPY.TITLE = ['A friend is waiting for you. Click to walk with them.', 'Join them', false, false, 'walk alone']; }
  const $ = (s) => root.querySelector(s);
  const line = $('[data-line]'), main = $('[data-main]'), open = $('[data-open]'), bar = $('.bar'), quiet = $('[data-quiet]'), cam = $('[data-cam]');
  const who = $('[data-name]'); if (invited) { open.href = '?source=tab' + location.hash; who.value = invited.name; who.addEventListener('change', () => invited.setName(who.value)); }
  // the picture begins to move as soon as the film is here. Not for people who asked their system for less motion, and not on a line that is paid by the megabyte
  const film = $('.film'); if (film && !matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData) { film.addEventListener('playing', () => film.classList.add('on'), { once: true }); film.src = BASE + 'icons/gate.webm'; film.play().catch(() => {}); }
  let current = 'BLANK';
  const wait = new Waiting({ invited: !!invited }), num = $('[data-num]'), col = $('.col'); let last = 0, turn = 0, seen = -1; bar.hidden = num.hidden = true; root.built = (k, hint) => wait.built(k, hint);
  const say = () => { line.classList.add('away'); setTimeout(() => { if (!bar.hidden) line.textContent = wait.next(); line.classList.remove('away'); }, 450); };
  const tick = (ts) => {
    if (bar.hidden) return; const dt = Math.min(.1, (ts - last) / 1000 || 0); last = ts; wait.got(progress.done, progress.total); bar.style.setProperty('--p', wait.step(dt)); const n = wait.percent; if (n !== seen) { seen = n; num.textContent = n + ' %'; bar.setAttribute('aria-valuenow', n); }
    if (ts > turn && (current === 'LOADING' || current === 'WARMING')) { if (turn) say(); turn = ts + 5200; }
    requestAnimationFrame(tick);
  };
  onView((v, from) => {
    current = v; root.dataset.view = v;
    const [text, label, showOpen, showBar, quietLabel] = COPY[v];
    const waiting = v === 'LOADING' || v === 'WARMING'; col.setAttribute('aria-live', waiting ? 'off' : 'polite');      // the words change on their own: not something to read out again and again
    if (!waiting) line.textContent = text; else if (from !== 'LOADING') { wait.got(progress.done, progress.total); line.textContent = wait.next(); }
    main.hidden = !label; main.textContent = label ?? '';
    open.hidden = !showOpen; quiet.hidden = !quietLabel; quiet.textContent = quietLabel ?? '';
    cam.hidden = v !== 'TITLE' || !askCamera; who.hidden = v !== 'TITLE' || !invited;
    const was = bar.hidden; bar.hidden = num.hidden = !showBar; if (was && showBar) { last = performance.now(); turn = 0; requestAnimationFrame(tick); }
    if (v === 'GAME') setTimeout(() => { film?.pause(); film?.removeAttribute('src'); film?.load(); root.remove(); }, 1000);
  });
  main.addEventListener('click', (e) => { if (current === 'TITLE') { if (invited) invited.setName(who.value); onEnter(e); enter(); } else MAIN[current]?.(); });
  cam.addEventListener('click', (e) => { onEnter(e, 'camera'); enter(); });
  open.addEventListener('click', () => pressOpen({ onNoAnswer: () => { line.textContent = 'No window appeared? Open Moving World from Launchpad or the Dock.'; } }));
  quiet.addEventListener('click', (e) => { if (current === 'TITLE') { if (invited) invited.decline(); else onBeginAgain(); onEnter(e); enter(); } else continueInWebsite(); });
}
