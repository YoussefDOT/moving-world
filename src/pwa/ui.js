import { onView, progress, pressDownload, pressOpen, pressOpenViaChrome, continueInWebsite, retry, enter } from './gate.js';

const mb = () => (progress.total ? Math.min(1, progress.done / progress.total) : 0);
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

export function mountGate(root, { onEnter, saved = null, onBeginAgain = () => {}, askCamera = true }) {
  if (saved) COPY.TITLE = [saved.place ? `You stopped near ${saved.place}.` : 'Your place is kept.', 'Keep walking', false, false, 'start from the first bench'];
  const $ = (s) => root.querySelector(s);
  const line = $('[data-line]'), main = $('[data-main]'), open = $('[data-open]'), bar = $('.bar'), quiet = $('[data-quiet]'), cam = $('[data-cam]');
  let current = 'BLANK';
  bar.hidden = true;
  const tick = () => {
    if (bar.hidden) return;
    bar.style.setProperty('--p', mb()); bar.setAttribute('aria-valuenow', Math.round(mb() * 100));
    requestAnimationFrame(tick);
  };
  onView((v) => {
    current = v; root.dataset.view = v;
    const [text, label, showOpen, showBar, quietLabel] = COPY[v];
    line.textContent = text;
    main.hidden = !label; main.textContent = label ?? '';
    open.hidden = !showOpen; quiet.hidden = !quietLabel; quiet.textContent = quietLabel ?? '';
    cam.hidden = v !== 'TITLE' || !askCamera;
    const was = bar.hidden; bar.hidden = !showBar; if (was && showBar) tick();
    if (v === 'GAME') setTimeout(() => root.remove(), 1000);
  });
  main.addEventListener('click', (e) => { if (current === 'TITLE') { onEnter(e); enter(); } else MAIN[current]?.(); });
  cam.addEventListener('click', (e) => { onEnter(e, 'camera'); enter(); });
  open.addEventListener('click', () => pressOpen({ onNoAnswer: () => { line.textContent = 'No window appeared? Open Moving World from Launchpad or the Dock.'; } }));
  quiet.addEventListener('click', (e) => { if (current === 'TITLE') { onBeginAgain(); onEnter(e); enter(); } else continueInWebsite(); });
}
